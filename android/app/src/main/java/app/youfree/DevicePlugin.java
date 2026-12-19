package app.youfree;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Widget d'écran d'accueil et diffusion sur la TV (écran partagé Android). */
@CapacitorPlugin(name = "Device")
public class DevicePlugin extends Plugin {

    @PluginMethod
    public void updateWidget(PluginCall call) {
        getContext()
            .getSharedPreferences(YoutmusicWidget.PREFS, android.content.Context.MODE_PRIVATE)
            .edit()
            .putString("title", call.getString("title", ""))
            .putString("subtitle", call.getString("subtitle", ""))
            .putString("route", call.getString("route", ""))
            .apply();
        YoutmusicWidget.refresh(getContext());
        call.resolve();
    }

    /** Ouvre le réglage « Caster l'écran » (Chromecast, TV Miracast…). */
    @PluginMethod
    public void openCast(PluginCall call) {
        String[] actions = { Settings.ACTION_CAST_SETTINGS, "android.settings.WIFI_DISPLAY_SETTINGS", "com.samsung.wfd.LAUNCH_WFD_PICKER_DLG", Settings.ACTION_WIRELESS_SETTINGS };
        for (String a : actions) {
            try {
                getActivity().startActivity(new Intent(a).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
                return;
            } catch (ActivityNotFoundException ignored) {
                /* essaie le suivant */
            } catch (SecurityException ignored) {
                /* idem */
            }
        }
        call.reject("Diffusion d'écran indisponible sur ce téléphone");
    }
}
