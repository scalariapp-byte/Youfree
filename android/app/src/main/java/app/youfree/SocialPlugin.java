package app.youfree;

import android.content.Intent;
import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import org.json.JSONTokener;

/** TikTok, Instagram et Facebook dans l'écran de l'appli. */
@CapacitorPlugin(name = "Social")
public class SocialPlugin extends Plugin implements SocialPane.Host {
    private String js = "";
    private ValueCallback<Uri[]> picking;
    private ActivityResultLauncher<Intent> chooser;

    @Override
    public void load() {
        try (InputStream in = getContext().getResources().openRawResource(R.raw.social)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
            js = o.toString("UTF-8");
        } catch (Exception e) {
            js = "";
        }
        chooser = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), r -> {
            ValueCallback<Uri[]> cb = picking;
            picking = null;
            if (cb != null) cb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r.getResultCode(), r.getData()));
        });
    }

    @Override
    public void choose(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (picking != null) picking.onReceiveValue(null);
        picking = cb;
        try {
            chooser.launch(p.createIntent());
        } catch (Exception e) {
            picking = null;
            cb.onReceiveValue(null);
        }
    }

    @Override
    public void fail(String net) {
        JSObject o = new JSObject();
        o.put("net", net);
        notifyListeners("fail", o);
    }

    private static float f(PluginCall c, String k) {
        Double d = c.getDouble(k, 0.0);
        return d == null ? 0 : d.floatValue();
    }

    private static String conf(PluginCall c) {
        return c.getObject("conf", new JSObject()).toString();
    }

    @PluginMethod
    public void show(PluginCall call) {
        String net = call.getString("net", ""), url = call.getString("url", "");
        if (!SocialPane.known(net, url)) {
            call.reject("Adresse refusée");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (!WebProfiles.supported()) {
                call.reject(WebProfiles.TOO_OLD);
                return;
            }
            SocialPane.show(getActivity(), bridge.getWebView(), net, url, Boolean.TRUE.equals(call.getBoolean("open", false)), Boolean.TRUE.equals(call.getBoolean("dark", true)), js, conf(call),
                f(call, "x"), f(call, "y"), f(call, "w"), f(call, "h"), f(call, "vw"), this);
            call.resolve();
        });
    }

    @PluginMethod
    public void preload(PluginCall call) {
        String net = call.getString("net", ""), url = call.getString("url", "");
        getActivity().runOnUiThread(() -> {
            if (WebProfiles.supported() && SocialPane.known(net, url))
                SocialPane.preload(getActivity(), bridge.getWebView(), net, url, Boolean.TRUE.equals(call.getBoolean("dark", true)), js, conf(call),
                    f(call, "x"), f(call, "y"), f(call, "w"), f(call, "h"), f(call, "vw"), this);
            call.resolve();
        });
    }

    @PluginMethod
    public void bounds(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            SocialPane.bounds(bridge.getWebView(), f(call, "x"), f(call, "y"), f(call, "w"), f(call, "h"), f(call, "vw"));
            call.resolve();
        });
    }

    @PluginMethod
    public void config(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            SocialPane.config(call.getString("net", ""), js, conf(call));
            call.resolve();
        });
    }

    @PluginMethod
    public void hide(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            SocialPane.hide();
            call.resolve();
        });
    }

    /** Bouton de la barre : clic dans la page si elle le permet, sinon la page demandée. */
    @PluginMethod
    public void go(PluginCall call) {
        String net = call.getString("net", ""), url = call.getString("url", ""), what = call.getString("what", "");
        if (!SocialPane.known(net, url) || !what.matches("[a-z]{0,20}")) {
            call.reject("Adresse refusée");
            return;
        }
        getActivity().runOnUiThread(() -> {
            WebView w = SocialPane.web(net);
            if (w != null) w.evaluateJavascript("!!(window.__ecrinGo&&'" + what + "'&&window.__ecrinGo('" + what + "'))", v -> {
                if (!"true".equals(v)) w.loadUrl(url);
            });
            call.resolve();
        });
    }

    @PluginMethod
    public void back(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject o = new JSObject();
            o.put("done", SocialPane.back(call.getString("net", "")));
            call.resolve(o);
        });
    }

    /** Mode « retirer un bouton ». Rend ce qui a été touché depuis le début. */
    @PluginMethod
    public void pick(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView w = SocialPane.web(call.getString("net", ""));
            if (w == null) {
                call.reject("Page fermée");
                return;
            }
            w.evaluateJavascript("window.__ecrinPick?window.__ecrinPick(" + Boolean.TRUE.equals(call.getBoolean("on", false)) + "):'[]'", v -> {
                String json = "[]";
                try {
                    Object s = new JSONTokener(v).nextValue();
                    if (s instanceof String) json = (String) s;
                } catch (Exception e) {
                    // Page en cours de chargement : rien de choisi.
                }
                JSObject o = new JSObject();
                o.put("json", json);
                call.resolve(o);
            });
        });
    }

    /** Diagnostic : forme de la page affichée (jamais son contenu) et part de points clairs à l'écran. */
    @PluginMethod
    public void scan(PluginCall call) {
        String ask = call.getString("what", "");
        String what = "comment".equals(ask) || "kept".equals(ask) || "at".equals(ask) ? "'" + ask + "'" : "";
        getActivity().runOnUiThread(() -> {
            WebView w = SocialPane.web(call.getString("net", ""));
            if (w == null) {
                call.reject("Page fermée");
                return;
            }
            int light = what.isEmpty() ? SocialPane.light(w) : -1;
            w.evaluateJavascript("window.__ecrinScan?window.__ecrinScan(" + what + "):''", v -> {
                String json = "";
                try {
                    Object s = new JSONTokener(v).nextValue();
                    if (s instanceof String) json = (String) s;
                } catch (Exception e) {
                    // Page en cours de chargement.
                }
                JSObject o = new JSObject();
                o.put("json", json);
                o.put("light", light);
                call.resolve(o);
            });
        });
    }

    @PluginMethod
    public void state(PluginCall call) {
        JSObject o = new JSObject();
        o.put("logged", SocialPane.logged(call.getString("net", "")));
        call.resolve(o);
    }

    @PluginMethod
    public void logout(PluginCall call) {
        String net = call.getString("net", "");
        if (!SocialPane.own(net) && !SocialPane.known(net, SocialPane.home(net))) {
            call.reject("Site inconnu");
            return;
        }
        getActivity().runOnUiThread(() -> {
            SocialPane.logout(net);
            if (!SocialPane.own(net) && SocialPane.logged(net)) call.reject("Déconnexion impossible d’ici : déconnecte-toi depuis les réglages du site");
            else call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        SocialPane.pause();
    }

    @Override
    protected void handleOnResume() {
        SocialPane.resume();
    }
}
