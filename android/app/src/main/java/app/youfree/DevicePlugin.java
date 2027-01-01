package app.youfree;

import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.verify.domain.DomainVerificationManager;
import android.content.pm.verify.domain.DomainVerificationUserState;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Widget d'écran d'accueil et diffusion sur la TV (écran partagé Android). */
@CapacitorPlugin(name = "Device")
public class DevicePlugin extends Plugin {

    private static final String FILES = "youtmusic_files";

    /** Garde la liste des fichiers enregistrés (vidéos, musiques, exports) pour pouvoir les supprimer. */
    static synchronized void track(Context ctx, Uri uri) {
        if (uri == null) return;
        SharedPreferences p = ctx.getSharedPreferences(FILES, Context.MODE_PRIVATE);
        Set<String> set = new HashSet<>(p.getStringSet("uris", new HashSet<>()));
        set.add(uri.toString());
        p.edit().putStringSet("uris", set).apply();
    }

    /** Fichiers de l'appli : ceux notés + ceux de Téléchargements/Youfree (et Ecrin, Vidzik, Youtmusic, les anciens noms) qui lui appartiennent. */
    private Set<Uri> ownFiles() {
        Set<Uri> out = new LinkedHashSet<>();
        for (String s : getContext().getSharedPreferences(FILES, Context.MODE_PRIVATE).getStringSet("uris", new HashSet<>())) out.add(Uri.parse(s));
        if (Build.VERSION.SDK_INT >= 29) {
            String[] cols = { MediaStore.Downloads._ID };
            String where = MediaStore.Downloads.RELATIVE_PATH + " LIKE ? OR " + MediaStore.Downloads.RELATIVE_PATH + " LIKE ? OR " + MediaStore.Downloads.RELATIVE_PATH + " LIKE ? OR " + MediaStore.Downloads.RELATIVE_PATH + " LIKE ?";
            String[] args = { Environment.DIRECTORY_DOWNLOADS + "/Youfree/%", Environment.DIRECTORY_DOWNLOADS + "/Ecrin/%", Environment.DIRECTORY_DOWNLOADS + "/Vidzik/%", Environment.DIRECTORY_DOWNLOADS + "/Youtmusic/%" };
            try (Cursor c = getContext().getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cols, where, args, null)) {
                while (c != null && c.moveToNext()) out.add(Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(c.getLong(0))));
            } catch (Exception ignored) {
                /* pas d'accès */
            }
        }
        return out;
    }

    private long sizeOf(Uri u) {
        try (Cursor c = getContext().getContentResolver().query(u, new String[] { OpenableColumns.SIZE }, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getLong(0);
        } catch (Exception ignored) {
            /* fichier déjà supprimé */
        }
        return -1;
    }

    @PluginMethod
    public void filesInfo(PluginCall call) {
        long bytes = 0;
        int count = 0;
        for (Uri u : ownFiles()) {
            long n = sizeOf(u);
            if (n < 0) continue;
            count++;
            bytes += n;
        }
        JSObject r = new JSObject();
        r.put("count", count);
        r.put("bytes", bytes);
        call.resolve(r);
    }

    @PluginMethod
    public void deleteFiles(PluginCall call) {
        ContentResolver cr = getContext().getContentResolver();
        int done = 0, failed = 0;
        for (Uri u : ownFiles()) {
            try {
                boolean ok = DocumentsContract.isDocumentUri(getContext(), u) ? DocumentsContract.deleteDocument(cr, u) : cr.delete(u, null, null) > 0;
                if (ok) done++;
                else if (sizeOf(u) >= 0) failed++;
            } catch (Exception e) {
                if (sizeOf(u) >= 0) failed++;
            }
        }
        getContext().getSharedPreferences(FILES, Context.MODE_PRIVATE).edit().clear().apply();
        JSObject r = new JSObject();
        r.put("deleted", done);
        r.put("failed", failed);
        call.resolve(r);
    }

    /** Ouvre la fenêtre de désinstallation d'Android pour Youfree. */
    @PluginMethod
    public void uninstall(PluginCall call) {
        try {
            Intent i = new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
                getActivity().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
            } catch (Exception e2) {
                call.reject("Désinstallation impossible : " + e2.getMessage());
            }
        }
    }

    private android.graphics.drawable.Drawable savedBg;

    /** Plein écran total : barres d'état et de navigation cachées, vidéo jusque sous l'encoche. */
    @PluginMethod
    public void setImmersive(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
            if (Build.VERSION.SDK_INT >= 28) {
                WindowManager.LayoutParams lp = w.getAttributes();
                lp.layoutInDisplayCutoutMode = on ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
                w.setAttributes(lp);
            }
            // La bande de l'encoche (marge native de la WebView) devient noire en plein écran.
            if (on) {
                if (savedBg == null) savedBg = w.getDecorView().getBackground();
                w.getDecorView().setBackgroundColor(android.graphics.Color.BLACK);
            } else if (savedBg != null) {
                w.getDecorView().setBackground(savedBg);
                savedBg = null;
            }
            if (on) {
                c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsetsCompat.Type.systemBars());
            } else c.show(WindowInsetsCompat.Type.systemBars());
            call.resolve();
        });
    }

    /** Orientation de l'écran : landscape, portrait, ou auto (suit le réglage de rotation du téléphone). */
    @PluginMethod
    public void setOrientation(PluginCall call) {
        String mode = call.getString("mode", "auto");
        final int o = "landscape".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            : "portrait".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
        getActivity().runOnUiThread(() -> {
            getActivity().setRequestedOrientation(o);
            call.resolve();
        });
    }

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

    private static final String[][] OFFICIAL = {
        { "com.google.android.youtube", "YouTube" },
        { "com.zhiliaoapp.musically", "TikTok" },
        { "com.ss.android.ugc.trill", "TikTok" },
        { "com.instagram.android", "Instagram" },
        { "com.instagram.lite", "Instagram Lite" },
        { "com.facebook.katana", "Facebook" },
        { "com.facebook.lite", "Facebook Lite" },
    };

    /** Liens ouverts dans l'appli : depuis Android 12, c'est l'utilisateur qui l'autorise, adresse par adresse. */
    @PluginMethod
    public void linksState(PluginCall call) {
        int on = 0;
        int total = 0;
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                DomainVerificationUserState s = getContext().getSystemService(DomainVerificationManager.class).getDomainVerificationUserState(getContext().getPackageName());
                if (s != null) for (Integer v : s.getHostToStateMap().values()) {
                    total++;
                    if (s.isLinkHandlingAllowed() && v != DomainVerificationUserState.DOMAIN_STATE_NONE) on++;
                }
            } catch (Exception ignored) {
                /* état inconnu : affiché comme pas activé */
            }
        }
        JSArray apps = new JSArray();
        for (String[] a : OFFICIAL) {
            try {
                if (getContext().getPackageManager().getApplicationInfo(a[0], 0).enabled) apps.put(new JSObject().put("pkg", a[0]).put("name", a[1]));
            } catch (PackageManager.NameNotFoundException ignored) {
                /* pas installée */
            }
        }
        JSObject r = new JSObject();
        r.put("choose", Build.VERSION.SDK_INT >= 31);
        r.put("on", on);
        r.put("total", total);
        r.put("apps", apps);
        call.resolve(r);
    }

    @PluginMethod
    public void openLinks(PluginCall call) {
        String pkg = getContext().getPackageName();
        for (String[] a : OFFICIAL) if (a[0].equals(call.getString("pkg"))) pkg = a[0];
        String[] actions = Build.VERSION.SDK_INT >= 31 ? new String[] { Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS, Settings.ACTION_APPLICATION_DETAILS_SETTINGS } : new String[] { Settings.ACTION_APPLICATION_DETAILS_SETTINGS };
        for (String a : actions) {
            try {
                getActivity().startActivity(new Intent(a, Uri.fromParts("package", pkg, null)));
                call.resolve();
                return;
            } catch (ActivityNotFoundException | SecurityException ignored) {
                /* essaie le suivant */
            }
        }
        call.reject("Réglage introuvable : Paramètres › Applications › Youfree › Ouvrir par défaut");
    }

    /** Reconnaissance de musique de Google (« Quel est ce titre ? »), le son continue de jouer. */
    @PluginMethod
    public void recognizeSong(PluginCall call) {
        Intent[] intents = {
            new Intent("com.google.android.googlequicksearchbox.MUSIC_SEARCH"),
            new Intent("com.google.android.googlequicksearchbox.MUSIC_SEARCH").setPackage("com.google.android.googlequicksearchbox"),
            new Intent(Intent.ACTION_VIEW, Uri.parse("shazam://recognize")),
        };
        for (Intent it : intents) {
            try {
                getActivity().startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
                return;
            } catch (ActivityNotFoundException ignored) {
                /* essaie le suivant */
            } catch (SecurityException ignored) {
                /* idem */
            }
        }
        call.reject("Aucune appli de reconnaissance musicale (Google ou Shazam) sur ce téléphone");
    }
}
