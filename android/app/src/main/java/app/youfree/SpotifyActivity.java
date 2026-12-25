package app.youfree;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayDeque;
import java.util.LinkedHashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Le site de Spotify dans une fenêtre : l'utilisateur s'y connecte lui-même, puis l'appli lit les listes affichées
 * à l'écran en les faisant défiler. Aucun mot de passe ni cookie n'est lu.
 */
public class SpotifyActivity extends Activity {
    /** Résultat (trop gros pour un Intent), lu une fois par WebLoginPlugin. */
    static String result = "";
    private static final String HOME = "https://open.spotify.com/";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ArrayDeque<String> todo = new ArrayDeque<>();
    private final JSONArray lists = new JSONArray();
    private WebView web;
    private TextView info, one, all;
    private String reader = "";
    private boolean busy = false;
    private int total = 0, failed = 0, run = 0, waits = 0;

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private TextView button(String label, int color, int text) {
        TextView t = new TextView(this);
        t.setText(label);
        t.setTextColor(text);
        t.setTextSize(15);
        t.setGravity(Gravity.CENTER);
        t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(24));
        t.setBackground(g);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(48), 1);
        p.setMargins(dp(4), dp(8), dp(4), dp(8));
        t.setLayoutParams(p);
        return t;
    }

    static boolean allowed(Uri u) {
        String h = u.getHost();
        return "https".equals(u.getScheme()) && h != null;
    }

    static boolean spotify(String url) {
        return url != null && "open.spotify.com".equals(Uri.parse(url).getHost());
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        result = "";
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try (InputStream in = getResources().openRawResource(R.raw.spotify_reader)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
            reader = o.toString("UTF-8");
        } catch (Exception e) {
            finish();
            return;
        }
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(18, 18, 18));
        root.setFitsSystemWindows(true);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView close = new TextView(this);
        close.setText("✕");
        close.setTextColor(Color.WHITE);
        close.setTextSize(20);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription("Fermer");
        close.setLayoutParams(new LinearLayout.LayoutParams(dp(48), dp(48)));
        close.setOnClickListener(v -> end());
        top.addView(close);
        info = new TextView(this);
        info.setTextColor(Color.WHITE);
        info.setTextSize(13);
        info.setPadding(0, dp(6), dp(12), dp(6));
        info.setText("Connecte-toi à Spotify (e-mail conseillé), puis touche « Tout importer ». Ou ouvre une playlist et touche « Cette playlist ».");
        top.addView(info, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        root.addView(top);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // Version ordinateur du site : la version mobile renvoie vers l'appli Spotify et n'affiche pas les listes entières.
        s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + chrome(s.getUserAgentString()) + " Safari/537.36");
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        CookieManager.getInstance().setAcceptCookie(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !allowed(r.getUrl());
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        LinearLayout bottom = new LinearLayout(this);
        bottom.setPadding(dp(8), 0, dp(8), 0);
        one = button("Cette playlist", Color.rgb(50, 50, 50), Color.WHITE);
        all = button("Tout importer", Color.rgb(30, 215, 96), Color.BLACK);
        bottom.addView(one);
        bottom.addView(all);
        root.addView(bottom);
        setContentView(root);
        one.setOnClickListener(v -> {
            if (busy) end();
            else readHere();
        });
        all.setOnClickListener(v -> readAll());
        // Lien public : lu tout de suite, sans connexion.
        String url = getIntent().getStringExtra("url");
        if (spotify(url) && url.startsWith(HOME)) {
            working(true);
            total = 1;
            say("Ouverture de la playlist…");
            web.loadUrl(url);
            main.postDelayed(() -> read(Uri.parse(url).getPath(), this::end), 1500);
        } else web.loadUrl(HOME);
    }

    private static String chrome(String ua) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("Chrome/([\\d.]+)").matcher(ua);
        return m.find() ? m.group(1) : "140.0.0.0";
    }

    private void say(String t) {
        info.setText(t);
    }

    private void working(boolean on) {
        busy = on;
        all.setVisibility(on ? View.GONE : View.VISIBLE);
        one.setText(on ? "Arrêter et garder ce qui est lu" : "Cette playlist");
    }

    private void readHere() {
        String u = web.getUrl();
        if (!spotify(u) || !u.matches(".*/(playlist|album|collection/tracks).*")) {
            say("Ouvre d’abord une playlist (ou « Titres likés »), puis touche « Cette playlist ».");
            return;
        }
        working(true);
        total = 1;
        read("", this::end);
    }

    private void readAll() {
        if (!spotify(web.getUrl())) {
            say("Termine d’abord la connexion : l’import commence sur la page d’accueil de Spotify.");
            return;
        }
        working(true);
        say("Recherche de tes playlists…");
        start("library", "", json -> {
            Set<String> ids = new LinkedHashSet<>();
            JSONArray a = json.optJSONArray("paths");
            for (int i = 0; a != null && i < a.length(); i++) if (a.optString(i).matches("(playlist/[A-Za-z0-9]{22}|collection/tracks)")) ids.add(a.optString(i));
            if (ids.isEmpty()) {
                working(false);
                say("Aucune playlist trouvée. Vérifie que tu es connecté et que « Bibliothèque » est visible, ou ouvre une playlist et touche « Cette playlist ».");
                return;
            }
            todo.addAll(ids);
            total = ids.size();
            nextList();
        });
    }

    private void nextList() {
        String path = todo.poll();
        if (path == null) {
            end();
            return;
        }
        say("Playlist " + (total - todo.size()) + " sur " + total + "…");
        web.loadUrl(HOME + path);
        main.postDelayed(() -> read(path, this::nextList), 1500);
    }

    private void read(String path, Runnable then) {
        start("tracks", path, json -> {
            JSONArray t = json.optJSONArray("tracks");
            if (t != null && t.length() > 0) lists.put(json);
            else failed++;
            then.run();
        });
    }

    interface Got {
        void json(JSONObject o);
    }

    /** Lance la lecture dans la page puis relève son avancement (la page n'a aucun accès à l'appli). */
    private void start(String what, String path, Got got) {
        int id = ++run;
        waits = 0;
        poll(id, what, path, got, 0);
    }

    private void poll(int id, String what, String path, Got got, int ticks) {
        if (id != run || isFinishing()) return;
        // Garde-fou : une page qui ne répond plus ne bloque pas les autres.
        if (ticks > 900 || !spotify(web.getUrl())) {
            got.json(new JSONObject());
            return;
        }
        // Le script s'installe une seule fois par page ; après un changement de page il se réinstalle ici.
        web.evaluateJavascript("(function(){" + reader + "\nreturn vidzikRead('" + what + "','" + path + "')})()", v -> {
            if (id != run || isFinishing()) return;
            JSONObject o = null;
            try {
                o = new JSONObject(v);
            } catch (Exception e) {
                // Page en cours de chargement.
            }
            // Page jamais arrivée (30 s) : on passe à la suivante.
            if ((o == null || o.optBoolean("wait")) && ++waits > 75) {
                got.json(new JSONObject());
                return;
            }
            if (o != null && o.optBoolean("done")) {
                got.json(o);
                return;
            }
            if (o != null && o.optInt("count") > 0) say((total > 1 ? "Playlist " + (total - todo.size()) + " sur " + total + " : " : "") + o.optString("name") + " — " + o.optInt("count") + (o.optInt("total") > 0 ? " / " + o.optInt("total") : "") + " titres");
            main.postDelayed(() -> poll(id, what, path, got, ticks + 1), 400);
        });
    }

    private void end() {
        run++;
        if (lists.length() > 0) {
            JSONObject o = new JSONObject();
            try {
                o.put("lists", lists);
                o.put("failed", failed);
            } catch (Exception e) {
                // Impossible : clés fixes.
            }
            result = o.toString();
            setResult(RESULT_OK);
        }
        finish();
    }

    @Override
    public void onBackPressed() {
        if (!busy && web != null && web.canGoBack()) web.goBack();
        else end();
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        CookieManager.getInstance().flush();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
