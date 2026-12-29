package app.youfree;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Message;
import android.view.ContextThemeWrapper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * TikTok, Instagram et Facebook affichés dans l'écran de l'appli, sous sa propre barre.
 * Chaque site garde sa page quand on passe à un autre. Tout se passe sur le fil principal.
 */
final class SocialPane {
    interface Host {
        void fail(String net);

        void choose(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p);
    }

    private static final class Site {
        WebView web;
        ScriptHandler script;
        boolean loaded = false;
        String conf = "{}";
    }

    private static final Map<String, Site> sites = new HashMap<>();
    private static FrameLayout box;
    private static String current = "";
    private static Dialog popup;
    private static WebView popupWeb;
    private static boolean dark = true;

    private SocialPane() {}

    /** Seuls ces sites s'ouvrent ici, et chacun à sa place. */
    static boolean known(String net, String url) {
        if (net == null || url == null) return false;
        Uri u = Uri.parse(url);
        String h = u.getHost();
        if (!"https".equals(u.getScheme()) || h == null || u.getUserInfo() != null) return false;
        if (own(net)) return h.indexOf('.') > 0;
        switch (net) {
            case "tiktok":
                return h.equals("www.tiktok.com");
            case "instagram":
                return h.equals("www.instagram.com");
            case "facebook":
                return h.equals("m.facebook.com") || h.equals("www.facebook.com");
            default:
                return false;
        }
    }

    /** Site ajouté par l'utilisateur : affiché tel quel, sans script de l'appli. */
    static boolean own(String net) {
        return net != null && net.matches("site_[a-z0-9]{1,12}");
    }

    /** « m.site.co.uk » et « www.site.co.uk » : même site. */
    private static String root(String host) {
        if (host == null) return "";
        String[] p = host.split("\\.");
        int n = p.length > 2 && p[p.length - 1].length() == 2 && p[p.length - 2].matches("co|com|org|net|gov|ac") ? 3 : 2;
        StringBuilder b = new StringBuilder();
        for (int i = Math.max(0, p.length - n); i < p.length; i++) b.append('.').append(p[i]);
        return b.toString();
    }

    /** Fenêtres de connexion proposées par beaucoup de sites. */
    private static boolean login(String host) {
        return host != null && (host.equals("accounts.google.com") || host.equals("appleid.apple.com") || host.equals("www.facebook.com") || host.equals("m.facebook.com"));
    }

    static String home(String net) {
        return "tiktok".equals(net) ? "https://www.tiktok.com/" : "instagram".equals(net) ? "https://www.instagram.com/" : "https://m.facebook.com/";
    }

    static boolean logged(String net) {
        CookieManager cm = WebProfiles.cookies();
        String c = cm == null ? null : cm.getCookie(home(net));
        return c != null && java.util.regex.Pattern.compile("(^|;\\s*)" + ("facebook".equals(net) ? "c_user" : "sessionid") + "=[^;\\s]").matcher(c).find();
    }

    private static Set<String> origins(String net) {
        Set<String> s = new HashSet<>();
        s.add("https://*." + net + ".com");
        return s;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private static void prepare(Activity a, WebView w, String net, Host host) {
        WebProfiles.attach(w);
        w.setBackgroundColor(dark ? Color.rgb(17, 17, 19) : Color.WHITE);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportMultipleWindows(true);
        s.setTextZoom(100);
        // TikTok : sa version ordinateur est complète (J'aime, commentaires, abonnements) ; la mobile renvoie vers son appli.
        s.setUserAgentString("tiktok".equals(net)
            ? "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + SpotifyActivity.chrome(s.getUserAgentString()) + " Safari/537.36"
            : s.getUserAgentString().replace("; wv", "").replaceAll("Version/[\\d.]+ ", ""));
        // Un site sans mode sombre est assombri par le navigateur.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, dark && !own(net));
        CookieManager cm = WebProfiles.cookies();
        if (cm != null) cm.setAcceptThirdPartyCookies(w, true);
        w.setWebChromeClient(own(net) ? new Player(a, net, host) : new Chrome(a, net, host));
    }

    private static class Chrome extends WebChromeClient {
        final Activity a;
        final String net;
        final Host host;

        Chrome(Activity a, String net, Host host) {
            this.a = a;
            this.net = net;
            this.host = host;
        }

        /** Sans image, Android met une grosse flèche grise sur chaque vidéo qui charge. */
        @Override
        public android.graphics.Bitmap getDefaultVideoPoster() {
            return android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888);
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            host.choose(cb, p);
            return true;
        }

        /** « Continuer avec Google » s'ouvre par-dessus, puis se referme. */
        @Override
        public boolean onCreateWindow(WebView v, boolean dialog, boolean user, Message msg) {
            if (!user || popup != null) return false;
            popupWeb = new WebView(themed(a));
            prepare(a, popupWeb, net, host);
            popupWeb.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v2, WebResourceRequest r) {
                    String p = r.getUrl().getScheme();
                    return !("https".equals(p) || "about".equals(p));
                }
            });
            popup = new Dialog(a, android.R.style.Theme_Black_NoTitleBar);
            popup.setContentView(popupWeb);
            popup.setOnDismissListener(d -> dropPopup());
            popup.show();
            ((WebView.WebViewTransport) msg.obj).setWebView(popupWeb);
            msg.sendToTarget();
            return true;
        }

        @Override
        public void onCloseWindow(WebView w2) {
            if (popup != null) popup.dismiss();
        }
    }

    private static View full;
    private static WebChromeClient.CustomViewCallback fullEnd;

    /** Site ajouté : vidéo en plein écran, vidéos protégées, et fenêtres de pub bloquées. */
    private static final class Player extends Chrome {
        Player(Activity a, String net, Host host) {
            super(a, net, host);
        }

        @Override
        public void onShowCustomView(View v, CustomViewCallback cb) {
            if (full != null) {
                cb.onCustomViewHidden();
                return;
            }
            full = v;
            fullEnd = cb;
            v.setBackgroundColor(Color.BLACK);
            v.setKeepScreenOn(true);
            ((ViewGroup) a.getWindow().getDecorView()).addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            bars(a, false);
            a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        }

        @Override
        public void onHideCustomView() {
            leaveFull(a);
        }

        /** Films protégés (France TV, TF1…). Micro et caméra restent refusés. */
        @Override
        public void onPermissionRequest(PermissionRequest r) {
            for (String k : r.getResources()) if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(k)) {
                r.grant(new String[] { k });
                return;
            }
            r.deny();
        }

        /** La fenêtre demandée n'est montrée que pour se connecter ; un lien du même site s'ouvre dans la page. */
        @Override
        public boolean onCreateWindow(WebView v, boolean dialog, boolean user, Message msg) {
            if (!user || popup != null) return false;
            dropPopup();
            WebView p = popupWeb = new WebView(themed(a));
            prepare(a, p, net, host);
            p.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView x, WebResourceRequest r) {
                    Uri u = r.getUrl();
                    if (popup != null) return !"https".equals(u.getScheme());
                    if (p != popupWeb) return true;
                    if (login(u.getHost()) && "https".equals(u.getScheme())) {
                        popup = new Dialog(a, android.R.style.Theme_Black_NoTitleBar);
                        popup.setContentView(p);
                        popup.setOnDismissListener(d -> dropPopup());
                        popup.show();
                        return false;
                    }
                    if ("about".equals(u.getScheme())) return false;
                    WebView main = web(net);
                    if (main != null && known(net, u.toString()) && root(u.getHost()).equals(root(Uri.parse(String.valueOf(main.getUrl())).getHost()))) main.loadUrl(u.toString());
                    dropPopup();
                    return true;
                }
            });
            ((WebView.WebViewTransport) msg.obj).setWebView(p);
            msg.sendToTarget();
            return true;
        }
    }

    private static void bars(Activity a, boolean on) {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(a.getWindow(), a.getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (on) c.show(WindowInsetsCompat.Type.systemBars());
        else c.hide(WindowInsetsCompat.Type.systemBars());
    }

    private static boolean leaveFull(Activity a) {
        if (full == null) return false;
        View v = full;
        WebChromeClient.CustomViewCallback cb = fullEnd;
        full = null;
        fullEnd = null;
        if (v.getParent() != null) ((ViewGroup) v.getParent()).removeView(v);
        bars(a, true);
        a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        cb.onCustomViewHidden();
        return true;
    }

    private static void dropPopup() {
        WebView p = popupWeb;
        popup = null;
        popupWeb = null;
        if (p != null) p.post(p::destroy);
    }

    /** Le thème de la fenêtre dit aux sites s'il faut s'afficher en sombre. */
    private static ContextThemeWrapper themed(Activity a) {
        return new ContextThemeWrapper(a, dark ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar);
    }

    static void show(Activity a, WebView page, String net, String url, boolean open, boolean night, String js, String conf, float x, float y, float w, float h, float vw, Host host) {
        frame(a, page, night);
        Site s = site(a, net, js, host);
        config(net, js, conf);
        for (Map.Entry<String, Site> e : sites.entrySet()) {
            boolean on = e.getKey().equals(net);
            WebView v = e.getValue().web;
            v.setVisibility(on ? View.VISIBLE : View.GONE);
            if (on) {
                v.onResume();
                mute(v, false);
                v.evaluateJavascript("window.__ecrinWake&&window.__ecrinWake()", null);
            } else quiet(v);
        }
        current = net;
        bounds(page, x, y, w, h, vw);
        box.setVisibility(View.VISIBLE);
        if (open || !s.loaded) {
            s.loaded = true;
            s.web.loadUrl(url);
        }
    }

    /** Page préparée sans être montrée : au toucher, elle est déjà là. */
    static void preload(Activity a, WebView page, String net, String url, boolean night, String js, String conf, float x, float y, float w, float h, float vw, Host host) {
        if (box != null) return;
        frame(a, page, night);
        box.setVisibility(View.INVISIBLE);
        Site s = site(a, net, js, host);
        config(net, js, conf);
        bounds(page, x, y, w, h, vw);
        s.loaded = true;
        mute(s.web, true);
        s.web.loadUrl(url);
        // Chargée : elle ne travaille plus tant qu'on ne l'ouvre pas.
        s.web.postDelayed(() -> {
            if (sites.get(net) == s && !showing()) quiet(s.web);
        }, 20000);
    }

    private static void frame(Activity a, WebView page, boolean night) {
        if (night != dark || (box != null && box.getContext() != a)) destroy();
        dark = night;
        if (box != null) return;
        box = new FrameLayout(a);
        ((ViewGroup) page.getParent()).addView(box);
    }

    /** Trois sites gardés sur un téléphone à grande mémoire, deux sinon. */
    private static int room(Activity a) {
        android.app.ActivityManager.MemoryInfo m = new android.app.ActivityManager.MemoryInfo();
        ((android.app.ActivityManager) a.getSystemService(android.content.Context.ACTIVITY_SERVICE)).getMemoryInfo(m);
        return m.totalMem > 5_500_000_000L ? 3 : 2;
    }

    private static Site site(Activity a, String net, String js, Host host) {
        Site s = sites.get(net);
        if (s == null) {
            if (sites.size() >= room(a)) for (String k : new HashSet<>(sites.keySet())) if (!k.equals(current)) drop(k);
            s = new Site();
            s.web = new WebView(themed(a));
            sites.put(net, s);
            prepare(a, s.web, net, host);
            Site me = s;
            s.web.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                    // « intent: », « market: »… : jamais d'autre appli ouverte à la place de celle-ci.
                    String p = r.getUrl().getScheme();
                    // Vieux lien non sécurisé d'un site ajouté : essayé en version sécurisée.
                    if ("http".equals(p) && own(net) && r.isForMainFrame()) v.loadUrl(r.getUrl().buildUpon().scheme("https").build().toString());
                    return !("https".equals(p) || "about".equals(p));
                }

                @Override
                public void onPageStarted(WebView v, String u, android.graphics.Bitmap f) {
                    // Vieux navigateur intégré : le script d'adaptation arrive un peu plus tard.
                    if (me.script == null) inject(me, net, js);
                }

                @Override
                public void onPageFinished(WebView v, String u) {
                    if (me.script == null) inject(me, net, js);
                    CookieManager cm = WebProfiles.cookies();
                    if (cm != null) cm.flush();
                }

                @Override
                public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                    if (!r.isForMainFrame()) return;
                    drop(net);
                    host.fail(net);
                }

                @Override
                public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                    drop(net);
                    host.fail(net);
                    return true;
                }
            });
            box.addView(s.web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        return s;
    }

    private static void inject(Site s, String net, String js) {
        String h = s.web.getUrl() == null ? null : Uri.parse(s.web.getUrl()).getHost();
        if (h != null && (h.equals(net + ".com") || h.endsWith("." + net + ".com"))) s.web.evaluateJavascript("window.__ecrinConf=" + s.conf + ";" + js, null);
    }

    /** Boutons masqués : appliqués tout de suite, et à chaque page suivante. */
    static void config(String net, String js, String conf) {
        Site s = sites.get(net);
        if (s == null || own(net)) return;
        s.conf = conf;
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            if (s.script != null) s.script.remove();
            s.script = WebViewCompat.addDocumentStartJavaScript(s.web, "window.__ecrinConf=" + conf + ";" + js, origins(net));
        }
        s.web.evaluateJavascript("window.__ecrinSet&&window.__ecrinSet(" + conf + ")", null);
    }

    static void bounds(WebView page, float x, float y, float w, float h, float vw) {
        if (box == null || vw <= 0) return;
        float k = page.getWidth() / vw;
        ViewGroup.LayoutParams p = box.getLayoutParams();
        p.width = Math.round(w * k);
        p.height = Math.round(h * k);
        box.setLayoutParams(p);
        box.setX(page.getX() + x * k);
        box.setY(page.getY() + y * k);
    }

    /** Coupé par le navigateur lui-même : une page cachée ne fait aucun son, quoi que fasse le site. */
    private static void mute(WebView w, boolean on) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)) WebViewCompat.setAudioMuted(w, on);
    }

    private static void quiet(WebView w) {
        mute(w, true);
        // Connexion et vérifications déjà faites : enregistrées, pour ne pas être redemandées si l'appli est fermée.
        CookieManager cm = WebProfiles.cookies();
        if (cm != null) cm.flush();
        w.evaluateJavascript("window.__ecrinQuiet?window.__ecrinQuiet():document.querySelectorAll('video,audio').forEach(function(m){m.pause()})", null);
        w.onPause();
    }

    static void hide() {
        if (box == null) return;
        leaveFull((Activity) box.getContext());
        box.setVisibility(View.GONE);
        for (Site s : sites.values()) quiet(s.web);
    }

    static boolean showing() {
        return box != null && box.getVisibility() == View.VISIBLE;
    }

    static void pause() {
        if (showing()) for (Site s : sites.values()) quiet(s.web);
    }

    static void resume() {
        Site s = sites.get(current);
        if (!showing() || s == null) return;
        s.web.onResume();
        mute(s.web, false);
        s.web.evaluateJavascript("window.__ecrinWake&&window.__ecrinWake()", null);
    }

    static WebView web(String net) {
        Site s = sites.get(net);
        return s == null ? null : s.web;
    }

    /** Part de l'écran très claire, de 0 à 100 ; -1 si on ne peut pas la mesurer. L'image n'est pas gardée. */
    static int light(WebView w) {
        android.graphics.Bitmap b = null;
        try {
            int n = 40, m = 72;
            if (w.getWidth() < 1 || w.getHeight() < 1) return -1;
            b = android.graphics.Bitmap.createBitmap(n, m, android.graphics.Bitmap.Config.ARGB_8888);
            android.graphics.Canvas c = new android.graphics.Canvas(b);
            c.scale((float) n / w.getWidth(), (float) m / w.getHeight());
            c.translate(-w.getScrollX(), -w.getScrollY());
            w.draw(c);
            int hit = 0;
            for (int y = 0; y < m; y++) for (int x = 0; x < n; x++) {
                int p = b.getPixel(x, y);
                if (Color.alpha(p) > 200 && Color.red(p) > 225 && Color.green(p) > 225 && Color.blue(p) > 225) hit++;
            }
            return hit * 100 / (n * m);
        } catch (RuntimeException e) {
            return -1;
        } finally {
            if (b != null) b.recycle();
        }
    }

    static boolean back(String net) {
        if (box != null && leaveFull((Activity) box.getContext())) return true;
        WebView w = web(net);
        if (w == null || !w.canGoBack()) return false;
        w.goBack();
        return true;
    }

    static void drop(String net) {
        Site s = sites.remove(net);
        if (s == null) return;
        if (own(net) && net.equals(current) && box != null) leaveFull((Activity) box.getContext());
        if (box != null) box.removeView(s.web);
        // Appelé parfois depuis la page elle-même : détruite juste après.
        new android.os.Handler(android.os.Looper.getMainLooper()).post(s.web::destroy);
    }

    /** Autre compte, thème changé ou fenêtre fermée. */
    static void destroy() {
        if (popup != null) popup.dismiss();
        for (String k : new HashSet<>(sites.keySet())) drop(k);
        if (box != null && box.getParent() != null) ((ViewGroup) box.getParent()).removeView(box);
        box = null;
        current = "";
    }

    static void logout(String net) {
        drop(net);
        if (own(net)) return;
        if ("facebook".equals(net)) WebProfiles.forget("https://m.facebook.com/", "https://www.facebook.com/");
        else WebProfiles.forget(home(net));
    }

}
