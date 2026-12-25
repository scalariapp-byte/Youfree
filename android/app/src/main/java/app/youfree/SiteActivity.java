package app.youfree;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/**
 * Les sites officiels (YouTube Studio, TikTok) dans l'appli, avec la session du compte actif.
 * « tiktok » : l'utilisateur se connecte lui-même, puis l'appli lit le profil affiché et referme la fenêtre.
 */
public class SiteActivity extends Activity {
    static final String TIKTOK = "https://www.tiktok.com/";
    private static final int PICK = 7;
    /** Profil lu (trop gros pour un Intent), repris une fois par WebLoginPlugin. */
    static String result = "";

    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;
    private Dialog popup;
    private WebView popupWeb;
    private TextView info;
    private ProgressBar bar;
    private ValueCallback<Uri[]> picking;
    private String next = "", reader = "";
    /** Lecture du profil : 0 attente de connexion, 1 qui est connecté, 2 ses vidéos, 3 fini. */
    private int step = 0, tries = 0;
    private boolean read = false;

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    /** Seuls ces sites peuvent être ouverts depuis l'appli. */
    static boolean known(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url);
        String h = u.getHost();
        return "https".equals(u.getScheme()) && h != null && (h.equals("studio.youtube.com") || h.equals("www.youtube.com") || h.equals("www.tiktok.com"));
    }

    static boolean tiktokSession() {
        CookieManager cm = WebProfiles.cookies();
        String c = cm == null ? null : cm.getCookie(TIKTOK);
        return c != null && java.util.regex.Pattern.compile("(^|;\\s*)sessionid=[^;\\s]").matcher(c).find();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void prepare(WebView w) {
        WebProfiles.attach(w);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // Version ordinateur : les versions mobiles de Studio et de TikTok renvoient vers leur appli et cachent « Modifier ».
        s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + SpotifyActivity.chrome(s.getUserAgentString()) + " Safari/537.36");
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(true);
        s.setAllowFileAccess(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, true);
        CookieManager cm = WebProfiles.cookies();
        if (cm != null) cm.setAcceptThirdPartyCookies(w, true);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String p = r.getUrl().getScheme();
                return !("https".equals(p) || "about".equals(p));
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (v != web || next.isEmpty() || "about:blank".equals(url)) return;
                // Chaîne choisie : on ouvre maintenant la page demandée.
                String to = next;
                next = "";
                v.loadUrl(to);
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v, int p) {
                if (v != web) return;
                bar.setProgress(p);
                bar.setVisibility(p >= 100 ? View.INVISIBLE : View.VISIBLE);
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = cb;
                try {
                    startActivityForResult(params.createIntent(), PICK);
                } catch (Exception e) {
                    picking = null;
                    return false;
                }
                return true;
            }

            /** « Continuer avec Google » et les liens « nouvel onglet » s'ouvrent dans une fenêtre par-dessus. */
            @Override
            public boolean onCreateWindow(WebView v, boolean dialog, boolean user, Message msg) {
                if (!user || popup != null) return false;
                popupWeb = new WebView(SiteActivity.this);
                prepare(popupWeb);
                popup = new Dialog(SiteActivity.this, android.R.style.Theme_Black_NoTitleBar);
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
        });
    }

    private void dropPopup() {
        WebView p = popupWeb;
        popup = null;
        popupWeb = null;
        if (p != null) main.post(p::destroy);
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        overridePendingTransition(0, 0);
        result = "";
        String url = getIntent().getStringExtra("url"), before = getIntent().getStringExtra("before");
        read = getIntent().getBooleanExtra("read", false);
        if (WebProfiles.cookies() == null || !known(url)) {
            finish();
            return;
        }
        getWindow().setStatusBarColor(Color.rgb(17, 17, 19));
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(17, 17, 19));
        root.setFitsSystemWindows(true);
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView close = new TextView(this);
        close.setText("✕");
        close.setTextColor(Color.WHITE);
        close.setTextSize(20);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription("Fermer");
        close.setOnClickListener(v -> finish());
        top.addView(close, new LinearLayout.LayoutParams(dp(48), dp(48)));
        info = new TextView(this);
        info.setTextColor(Color.WHITE);
        info.setTextSize(15);
        info.setPadding(0, 0, dp(12), 0);
        String title = getIntent().getStringExtra("title");
        info.setText(title == null ? "" : title);
        top.addView(info, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        root.addView(top);
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));
        web = new WebView(new android.view.ContextThemeWrapper(this, android.R.style.Theme_Material_NoActionBar));
        web.setBackgroundColor(Color.rgb(17, 17, 19));
        prepare(web);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
        if (read) {
            try (InputStream in = getResources().openRawResource(R.raw.tiktok_reader)) {
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
                reader = o.toString("UTF-8");
            } catch (Exception e) {
                finish();
                return;
            }
            main.postDelayed(this::watch, 700);
        }
        if (known(before)) {
            next = url;
            web.loadUrl(before);
        } else web.loadUrl(url);
    }

    /** Attend la connexion, puis lit qui est connecté, puis ses vidéos. */
    private void watch() {
        if (isFinishing() || step == 3) return;
        if (step == 0) {
            if (tiktokSession()) {
                step = 1;
                tries = 0;
                info.setText("Connecté. Lecture de ton profil…");
                if (popup != null) popup.dismiss();
                web.loadUrl(TIKTOK + "foryou");
            }
            main.postDelayed(this::watch, step == 1 ? 2500 : 700);
            return;
        }
        ask("who", o -> {
            String id = o == null ? "" : o.optString("id");
            if (id.matches("[\\w.]{1,40}")) {
                step = 2;
                tries = 0;
                web.loadUrl(TIKTOK + "@" + id);
                main.postDelayed(() -> videos(id, o), 2500);
            } else if (++tries > 30) end(new JSONObject());
            else main.postDelayed(this::watch, 700);
        });
    }

    private void videos(String id, JSONObject who) {
        if (isFinishing() || step == 3) return;
        ask(id, o -> {
            boolean ready = o != null && !o.optBoolean("wait");
            if (ready && o.optInt("count") > 0) info.setText("Lecture de tes vidéos : " + o.optInt("count"));
            if (ready && o.optBoolean("done")) end(o);
            else if (++tries > 150) end(ready ? o : who);
            else main.postDelayed(() -> videos(id, who), 500);
        });
    }

    interface Got {
        void json(JSONObject o);
    }

    private void ask(String what, Got got) {
        String host = web.getUrl() == null ? null : Uri.parse(web.getUrl()).getHost();
        if (!"www.tiktok.com".equals(host)) {
            got.json(null);
            return;
        }
        web.evaluateJavascript("(function(){" + reader + "\nreturn ecrinTik('" + what + "')})()", v -> {
            if (isFinishing()) return;
            JSONObject o = null;
            try {
                o = new JSONObject(v);
            } catch (Exception e) {
                // Page en cours de chargement.
            }
            got.json(o);
        });
    }

    /** L'adresse de la photo expire en quelques jours : la photo elle-même est gardée. */
    private void end(JSONObject o) {
        step = 3;
        info.setText("Terminé");
        String avatar = o.optString("avatar");
        new Thread(() -> {
            String face = photo(avatar);
            main.post(() -> {
                try {
                    o.put("avatar", face);
                } catch (Exception e) {
                    // Impossible : clé fixe.
                }
                result = o.toString();
                setResult(RESULT_OK);
                finish();
            });
        }).start();
    }

    private static String photo(String url) {
        if (!url.startsWith("https://")) return "";
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            // Fichier public : aucun cookie n'est joint.
            c.setRequestProperty("Cookie", "");
            String type = c.getContentType();
            if (c.getResponseCode() != 200 || type == null || !type.matches("image/(jpeg|png|webp)")) return "";
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[8192];
                for (int n; (n = in.read(buf)) > 0; ) {
                    o.write(buf, 0, n);
                    if (o.size() > 300_000) return "";
                }
            }
            return "data:" + type + ";base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        } finally {
            if (c != null) c.disconnect();
        }
    }

    @Override
    protected void onActivityResult(int code, int res, Intent data) {
        super.onActivityResult(code, res, data);
        if (code != PICK || picking == null) return;
        picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
        picking = null;
    }

    @Override
    public void onBackPressed() {
        if (web != null && step == 0 && web.canGoBack()) web.goBack();
        else finish();
    }

    @Override
    public void finish() {
        super.finish();
        overridePendingTransition(0, 0);
    }

    @Override
    protected void onPause() {
        // Le son du site s'arrête avec la fenêtre.
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (popup != null) {
            popup.setOnDismissListener(null);
            popup.dismiss();
        }
        if (popupWeb != null) popupWeb.destroy();
        if (WebProfiles.cookies() != null) WebProfiles.cookies().flush();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
