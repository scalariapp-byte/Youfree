package app.youfree;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Démarre/arrête le service de lecture et renvoie les boutons du bandeau à l'appli. */
@CapacitorPlugin(name = "BackgroundPlayback")
public class BackgroundPlaybackPlugin extends Plugin {
    static BackgroundPlaybackPlugin instance;

    @Override
    public void load() {
        // Une lecture continue sans fenêtre : ses boutons restent les siens jusqu'à la reprise (takeOver).
        if (!MainActivity.hasKept()) instance = this;
    }

    static void emit(String action) {
        emit(action, -1);
    }

    static void emit(String action, long ms) {
        if (instance == null) return;
        JSObject o = new JSObject();
        o.put("action", action);
        if (ms >= 0) o.put("time", ms / 1000.0);
        instance.notifyListeners("action", o);
    }

    @PluginMethod
    public void update(PluginCall call) {
        PlaybackService.title = call.getString("title", "Youfree");
        PlaybackService.text = call.getString("text", "");
        PlaybackService.art = call.getString("art", "");
        PlaybackService.playing = Boolean.TRUE.equals(call.getBoolean("playing", true));
        PlaybackService.queue = Boolean.TRUE.equals(call.getBoolean("queue", false));
        PlaybackService.position = (long) (call.getDouble("time", 0.0) * 1000);
        PlaybackService.duration = (long) (call.getDouble("duration", 0.0) * 1000);
        if (!PlaybackService.refreshLive()) {
            Context c = getContext().getApplicationContext();
            Intent i = new Intent(c, PlaybackService.class).setAction("show");
            PlaybackService.starting();
            try {
                if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
                else c.startService(i);
            } catch (Exception e) {
                // Démarrage refusé en arrière-plan : la lecture continue sans bandeau.
                PlaybackService.started(null);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context c = getContext().getApplicationContext();
        if (PlaybackService.canStopNow()) c.stopService(new Intent(c, PlaybackService.class));
        call.resolve();
    }

    /** Fenêtre rouverte pendant la lecture : rend ce qui jouait, puis arrête l'ancienne page. */
    @PluginMethod
    public void takeOver(PluginCall call) {
        getBridge().executeOnMainThread(() -> MainActivity.takeOver(state -> {
            boolean was = instance != this;
            instance = this;
            // Rien à reprendre : le bandeau de l'ancienne page ne doit pas rester.
            if (was && state.isEmpty() && PlaybackService.canStopNow()) getContext().stopService(new Intent(getContext(), PlaybackService.class));
            JSObject o = new JSObject();
            o.put("state", state);
            call.resolve(o);
        }));
    }

    /** Vrai si le téléphone n'a pas le droit de couper l'appli pour économiser la batterie. */
    @PluginMethod
    public void battery(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        JSObject o = new JSObject();
        o.put("free", pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(o);
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void askBattery(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName())));
        } catch (Exception e) {
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())));
        }
        call.resolve();
    }
}
