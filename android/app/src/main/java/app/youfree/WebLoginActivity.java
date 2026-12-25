package app.youfree;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * Petit navigateur intégré (moteur Chromium d'Android) pour se connecter à YouTube avec son compte Google.
 * Quand la connexion est faite (cookie SAPISID présent sur youtube.com), on renvoie les cookies à l'appli.
 */
public class WebLoginActivity extends Activity {
    static final String START = "https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&hl=fr"
        + "&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Dm%26hl%3Dfr%26next%3Dhttps%253A%252F%252Fm.youtube.com%252F";
    private WebView web;
    private TextView address;
    private ProgressBar bar;
    private boolean done = false;

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.rgb(24, 24, 27));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(24, 24, 27));
        root.setFitsSystemWindows(true);

        // Barre du haut : fermer + adresse (comme un navigateur).
        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(6), dp(6), dp(12), dp(6));
        TextView close = new TextView(this);
        close.setText("✕");
        close.setTextColor(Color.WHITE);
        close.setTextSize(20);
        close.setGravity(Gravity.CENTER);
        close.setLayoutParams(new LinearLayout.LayoutParams(dp(44), dp(44)));
        close.setOnClickListener(v -> finish());
        top.addView(close);
        LinearLayout pill = new LinearLayout(this);
        pill.setOrientation(LinearLayout.VERTICAL);
        pill.setPadding(dp(14), dp(6), dp(14), dp(6));
        android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
        bg.setColor(Color.rgb(44, 44, 48));
        bg.setCornerRadius(dp(20));
        pill.setBackground(bg);
        TextView title = new TextView(this);
        title.setText("🔒 Connexion à YouTube");
        title.setTextColor(Color.WHITE);
        title.setTextSize(14);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        address = new TextView(this);
        address.setTextColor(Color.rgb(170, 170, 178));
        address.setTextSize(12);
        address.setSingleLine(true);
        address.setEllipsize(android.text.TextUtils.TruncateAt.END);
        pill.addView(title);
        pill.addView(address);
        top.addView(pill, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        root.addView(top);

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        web = new WebView(this);
        WebProfiles.attach(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // Google refuse les « WebView » : on se présente comme Chrome mobile (même moteur).
        String ua = s.getUserAgentString().replace("; wv", "").replaceAll("Version/[\\d.]+ ", "");
        s.setUserAgentString(ua);
        CookieManager cm = WebProfiles.cookies();
        if (cm == null) {
            finish();
            return;
        }
        cm.setAcceptThirdPartyCookies(web, true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v, int p) {
                bar.setProgress(p);
                bar.setVisibility(p >= 100 ? View.INVISIBLE : View.VISIBLE);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                // Seulement des pages chiffrées : ni http (mot de passe lisible sur le réseau), ni ouverture d'autres applis.
                return !"https".equals(r.getUrl().getScheme());
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap f) {
                address.setText(Uri.parse(url).getHost());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                address.setText(Uri.parse(url).getHost());
                check(url);
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
        web.loadUrl(START);
    }

    private void check(String url) {
        if (done) return;
        String host = Uri.parse(url).getHost();
        if (host == null || !(host.equals("youtube.com") || host.endsWith(".youtube.com"))) return;
        CookieManager cm = WebProfiles.cookies();
        if (cm == null) return;
        cm.flush();
        String c = cm.getCookie("https://www.youtube.com");
        if (c == null || !(c.contains("SAPISID=") || c.contains("__Secure-3PAPISID="))) return;
        done = true;
        confirm(0);
    }

    /** Le cookie arrive avant la fin : on attend que YouTube lui-même se dise connecté (8 s au plus). */
    private void confirm(int n) {
        if (isFinishing() || web == null) return;
        web.evaluateJavascript("(function(){try{return !!window.ytcfg.get('LOGGED_IN')}catch(e){return false}})()", v -> {
            if (!"true".equals(v) && n < 32) {
                new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> confirm(n + 1), 250);
                return;
            }
            CookieManager cm = WebProfiles.cookies();
            if (cm != null) cm.flush();
            setResult(RESULT_OK, new Intent());
            finish();
        });
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        web = null;
        super.onDestroy();
    }
}
