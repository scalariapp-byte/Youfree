package app.youfree;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Le compte YouTube connecté, utilisé par le navigateur même où l'on s'est connecté (fenêtre non affichée).
 * Une copie des cookies envoyée par un autre programme peut être ignorée par YouTube : il répond alors comme à un inconnu.
 * Tout se passe sur le fil principal.
 */
final class WebSession {
    private static final String HOME = "https://www.youtube.com/";
    private static final Handler main = new Handler(Looper.getMainLooper());
    /** Fenêtre des demandes : une page vide de youtube.com, gardée ouverte. */
    private static WebView web;
    private static boolean ready = false;
    private static int count = 0;

    interface Got {
        /** Null : pas de réponse (réseau coupé, délai dépassé). */
        void json(JSONObject o);
    }

    private WebSession() {}

    @SuppressLint("SetJavaScriptEnabled")
    private static WebView make(Context c) {
        WebView w = new WebView(c.getApplicationContext());
        WebProfiles.attach(w);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAllowFileAccess(false);
        s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + SpotifyActivity.chrome(s.getUserAgentString()) + " Safari/537.36");
        CookieManager cm = WebProfiles.cookies();
        if (cm != null) cm.setAcceptThirdPartyCookies(w, true);
        // Taille d'un écran d'ordinateur : le site prépare sa page comme s'il était affiché.
        w.layout(0, 0, 1280, 900);
        return w;
    }

    /** Autre compte, déconnexion, nouvelle connexion : la fenêtre de l'ancienne session disparaît. */
    static void close() {
        if (web != null) web.destroy();
        web = null;
        ready = false;
    }

    private static boolean here(WebView w) {
        return w.getUrl() != null && "www.youtube.com".equals(Uri.parse(w.getUrl()).getHost());
    }

    private static JSONObject parse(String v) {
        try {
            Object s = new JSONTokener(v).nextValue();
            return s instanceof String ? new JSONObject((String) s) : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** Une demande à l'interface de YouTube, faite depuis une page de youtube.com. */
    static void request(Context c, String url, JSONObject headers, String body, Got got) {
        if (web == null) {
            WebView w = web = make(c);
            w.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView v, String u) {
                    if (v == web) ready = here(v);
                }

                @Override
                public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                    if (v == web) close();
                    return true;
                }
            });
            // Page de texte, sans script ni image : elle ne sert que d'adresse de départ.
            w.loadUrl(HOME + "robots.txt");
        }
        send(web, "r" + (++count), url, headers, body, SystemClock.elapsedRealtime() + 25000, got);
    }

    private static void send(WebView w, String id, String url, JSONObject headers, String body, long until, Got got) {
        if (w != web || SystemClock.elapsedRealtime() > until - 10000) {
            if (w == web) close();
            // Rien n'est parti : l'appli peut refaire la demande autrement, même un commentaire.
            JSONObject o = new JSONObject();
            try {
                o.put("unsent", true);
            } catch (Exception e) {
                // Impossible : clé fixe.
            }
            got.json(o);
            return;
        }
        if (!ready) {
            main.postDelayed(() -> send(w, id, url, headers, body, until, got), 50);
            return;
        }
        String js = "(function(){var R=window.__r=window.__r||{};fetch(" + JSONObject.quote(url) + ",{method:'POST',credentials:'include',headers:" + headers + ",body:" + JSONObject.quote(body)
            + "}).then(function(r){return r.text().then(function(t){R." + id + "=JSON.stringify({status:r.status,body:t})})}).catch(function(){R." + id + "='{}'})})()";
        w.evaluateJavascript(js, v -> wait(w, id, until, got));
    }

    private static void wait(WebView w, String id, long until, Got got) {
        if (w != web || SystemClock.elapsedRealtime() > until) {
            got.json(null);
            return;
        }
        w.evaluateJavascript("(function(){var v=window.__r&&window.__r." + id + ";if(v)delete window.__r." + id + ";return v||null})()", v -> {
            JSONObject o = parse(v);
            if (o != null) {
                // Réseau coupé : la page de départ est peut-être une page d'erreur, elle sera rechargée à la prochaine demande.
                if (!o.has("status") && w == web) close();
                got.json(o.has("status") ? o : null);
            } else main.postDelayed(() -> wait(w, id, until, got), 60);
        });
    }

    /**
     * Ouvre une page de YouTube sans l'afficher et lit ce qu'elle montre : connecté ou non, et son contenu.
     * « signin » : Google rouvre la session YouTube tout seul si le compte est encore connecté chez lui.
     */
    static void page(Context c, String path, boolean data, Got got) {
        WebView w = make(c);
        boolean[] over = { false };
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !"https".equals(r.getUrl().getScheme());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                if (!over[0]) {
                    over[0] = true;
                    v.destroy();
                    got.json(null);
                }
                return true;
            }
        });
        w.loadUrl("signin".equals(path) ? WebLoginActivity.START.replace("app%3Dm%26", "app%3Ddesktop%26").replace("m.youtube.com", "www.youtube.com") : HOME + path);
        look(w, data, over, SystemClock.elapsedRealtime() + 16000, got);
    }

    private static void look(WebView w, boolean data, boolean[] over, long until, Got got) {
        if (over[0]) return;
        if (SystemClock.elapsedRealtime() > until) {
            // Resté sur la page de connexion de Google : la session est bien finie. Ailleurs : on ne sait pas.
            JSONObject o = null;
            if (w.getUrl() != null && "accounts.google.com".equals(Uri.parse(w.getUrl()).getHost())) {
                o = new JSONObject();
                try {
                    o.put("loggedIn", false);
                } catch (Exception e) {
                    // Impossible : clé fixe.
                }
            }
            done(w, over, o, got);
            return;
        }
        String js = "(function(){try{var c=window.ytcfg,d=window.ytInitialData;if(location.hostname!=='www.youtube.com'||!c||!c.get||c.get('LOGGED_IN')===undefined"
            + (data ? "||!d" : "") + ")return null;return JSON.stringify({loggedIn:!!c.get('LOGGED_IN'),index:String(c.get('SESSION_INDEX')||'0')" + (data ? ",data:d" : "") + "})}catch(e){return null}})()";
        w.evaluateJavascript(js, v -> {
            JSONObject o = parse(v);
            if (o == null) main.postDelayed(() -> look(w, data, over, until, got), 250);
            // Le temps que la page renouvelle ses cookies.
            else main.postDelayed(() -> done(w, over, o, got), data ? 0 : 1500);
        });
    }

    private static void done(WebView w, boolean[] over, JSONObject o, Got got) {
        if (over[0]) return;
        over[0] = true;
        CookieManager cm = WebProfiles.cookies();
        if (cm != null) cm.flush();
        w.destroy();
        got.json(o);
    }
}
