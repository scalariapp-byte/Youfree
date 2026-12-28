package app.youfree;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** Pendant la diffusion, c'est le téléphone qui donne la vidéo à la télé : Android ne doit pas l'endormir. */
public class TeleService extends Service {
    static volatile String name = "";
    /** Faux dès que la diffusion s'arrête, même si le service n'a pas fini de démarrer. */
    static volatile boolean wanted = false;
    private static volatile TeleService live;
    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;

    static void stop(Context c) {
        wanted = false;
        // Pas encore démarré : `onStartCommand` s'arrête tout seul (l'arrêter avant ferait planter l'appli).
        TeleService s = live;
        if (s != null) s.stopSelf();
    }

    @Override
    @SuppressWarnings("deprecation")
    public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && "stop".equals(i.getAction())) {
            new Thread(TelePlugin::end).start();
            if (live == null) stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("tele") == null)
            nm.createNotificationChannel(new NotificationChannel("tele", "Sur la télé", NotificationManager.IMPORTANCE_LOW));
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Notification.Builder b = (Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "tele") : new Notification.Builder(this))
            .setSmallIcon(R.drawable.ic_stat_ecrin)
            .setContentTitle("Sur la télé : " + name)
            .setOngoing(true)
            .setShowWhen(false)
            .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Arrêter", PendingIntent.getService(this, 1, new Intent(this, TeleService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE));
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(2, b.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(2, b.build());
        } catch (RuntimeException e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        live = this;
        if (!wanted) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (wake == null) {
            wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "youfree:tele");
            wake.setReferenceCounted(false);
            wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "youfree:tele");
            wifi.setReferenceCounted(false);
        }
        wake.acquire(6 * 60 * 60 * 1000L);
        wifi.acquire();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        if (live == this) live = null;
        if (wake != null && wake.isHeld()) wake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
