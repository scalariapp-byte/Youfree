package app.youfree;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Base64;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** Vidéo, Short ou musique sur la télé (voir Tele). */
@CapacitorPlugin(name = "Tele")
public class TelePlugin extends Plugin {
    /** Diffusion en cours, arrêtée aussi par le bouton de la notification. */
    static volatile Tele live;
    private final Map<String, Tele.Tv> known = new ConcurrentHashMap<>();
    private final ExecutorService work = Executors.newCachedThreadPool();

    @PluginMethod
    public void devices(PluginCall call) {
        work.execute(() -> {
            JSArray l = new JSArray();
            try {
                for (Tele.Tv d : Tele.search(2200)) {
                    known.put(d.id, d);
                    JSObject o = new JSObject();
                    o.put("id", d.id);
                    o.put("name", d.name);
                    o.put("model", d.model);
                    l.put(o);
                }
            } catch (InterruptedException e) {
                // Appli fermée.
            }
            JSObject r = new JSObject();
            r.put("devices", l);
            call.resolve(r);
        });
    }

    /** Coupe le son du téléphone pendant que la télé joue. */
    private void quiet(boolean on) {
        getBridge().executeOnMainThread(() -> {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)) WebViewCompat.setAudioMuted(getBridge().getWebView(), on);
        });
    }

    @PluginMethod
    public void connect(PluginCall call) {
        Tele.Tv d = known.get(call.getString("id", ""));
        if (d == null) {
            call.reject("Télé introuvable : relance la recherche");
            return;
        }
        end();
        work.execute(() -> {
            Tele[] me = new Tele[1];
            me[0] = new Tele(d, s -> {
                if (!s.optBoolean("connected") && live == me[0]) {
                    live = null;
                    quiet(false);
                    TeleService.stop(getContext());
                }
                try {
                    notifyListeners("state", JSObject.fromJSONObject(s));
                } catch (JSONException e) {
                    // Jamais : objet construit ici.
                }
            });
            live = me[0];
            try {
                me[0].open();
            } catch (Exception e) {
                call.reject(e.getMessage());
                return;
            }
            Context c = getContext().getApplicationContext();
            TeleService.name = d.name;
            TeleService.wanted = true;
            try {
                Intent i = new Intent(c, TeleService.class);
                if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
                else c.startService(i);
            } catch (RuntimeException e) {
                // Refusé en arrière-plan : la diffusion marche tant que l'appli est ouverte.
            }
            JSObject o = new JSObject();
            o.put("name", d.name);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void load(PluginCall call) {
        Tele t = live;
        if (t == null) {
            call.reject("Aucune télé connectée");
            return;
        }
        work.execute(() -> {
            try {
                String b = call.getString("b64");
                JSONObject o = call.getData();
                t.load(o, b == null ? null : Base64.decode(b, Base64.DEFAULT));
                quiet(true);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    /** Rien à envoyer (ou vidéo impossible à envoyer) : le téléphone retrouve son son. */
    @PluginMethod
    public void local(PluginCall call) {
        if (live != null) live.play(false);
        quiet(false);
        call.resolve();
    }

    @PluginMethod
    public void play(PluginCall call) {
        if (live != null) live.play(true);
        call.resolve();
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (live != null) live.play(false);
        call.resolve();
    }

    @PluginMethod
    public void seek(PluginCall call) {
        if (live != null) live.seek(call.getDouble("time", -1.0));
        call.resolve();
    }

    @PluginMethod
    public void rate(PluginCall call) {
        if (live != null) live.rate(call.getDouble("rate", 1.0));
        call.resolve();
    }

    @PluginMethod
    public void volume(PluginCall call) {
        if (live != null) live.volume(call.getDouble("level", -1.0));
        call.resolve();
    }

    static void end() {
        Tele t = live;
        if (t != null) t.stop();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        end();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        end();
        work.shutdownNow();
    }
}
